import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createServerClient: vi.fn(), cookies: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createServerClient }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));

import { configuration } from "../../src/lib/supabase/config";
import { serverClient, sessionClient } from "../../src/lib/supabase/server";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};
function connection(app = "") {
  const settings = configuration({ ...env, FLOCKTOW_APP_URL: app });
  if (settings.mode !== "supabase") throw Error("Konfigurasi tes tidak valid.");
  return settings;
}

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("Sesi Cloud di server Next.js", () => {
  it("memakai cookie HttpOnly per proyek, Secure pada HTTPS, dan tetap bisa login pada HTTP localhost", () => {
    sessionClient(connection("https://flocktow.example"), { getAll: () => [], setAll: () => {} });
    expect(mocks.createServerClient.mock.calls[0][2].cookieOptions).toMatchObject({
      name: "flocktow_cloud_abcdefghijklmnopqrst", httpOnly: true, sameSite: "lax", secure: true, path: "/",
    });
    sessionClient(connection(), { getAll: () => [], setAll: () => {} });
    expect(mocks.createServerClient.mock.calls[1][2].cookieOptions.secure).toBe(false);
  });
  it("mengirim permintaan privat tanpa cache dan menghentikan redirect kredensial", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    sessionClient(connection(), { getAll: () => [], setAll: () => {} });
    const transport = mocks.createServerClient.mock.calls[0][2].global.fetch;
    const abort = new AbortController();
    abort.abort();
    await transport(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, { signal: abort.signal, cache: "force-cache", redirect: "follow" });
    expect(fetch.mock.calls[0][1]).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it("membuat klien per permintaan dan mempertahankan atribut cookie saat sesi diperbarui", async () => {
    const first = { getAll: () => [{ name: "first", value: "1" }], set: vi.fn() };
    const second = { getAll: () => [{ name: "second", value: "2" }], set: vi.fn() };
    mocks.cookies.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    await serverClient(connection(), false);
    await serverClient(connection("https://flocktow.example"), true);
    const one = mocks.createServerClient.mock.calls[0][2].cookies;
    const two = mocks.createServerClient.mock.calls[1][2].cookies;
    expect(one.getAll()).toEqual([{ name: "first", value: "1" }]);
    expect(two.getAll()).toEqual([{ name: "second", value: "2" }]);
    const options = { secure: true, httpOnly: true, sameSite: "lax", path: "/" };
    one.setAll([{ name: "session", value: "new", options }]);
    two.setAll([{ name: "session", value: "new", options }]);
    expect(first.set).not.toHaveBeenCalled();
    expect(second.set).toHaveBeenCalledWith("session", "new", options);
  });
});
