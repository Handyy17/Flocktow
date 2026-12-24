import { describe, expect, it } from "vitest";
import { applicationOrigin, configuration, sameOrigin } from "../../src/lib/supabase/config";

const project = "abcdefghijklmnopqrst";
const env = {
  FLOCKTOW_MODE: "supabase", NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co/`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};

describe("Supabase Cloud dan origin aplikasi", () => {
  it("menghubungkan proyek lama dengan cookie khusus proyek dan tetap mendukung localhost", () => {
    const settings = configuration(env);
    expect(settings).toMatchObject({
      mode: "supabase", target: "cloud", url: `https://${project}.supabase.co`, cookie: `flocktow_cloud_${project}`,
    });
    expect(applicationOrigin("localhost:3000", settings)).toBe("http://localhost:3000");
    expect(applicationOrigin("localhost.example.org", settings)).toBeUndefined();
    expect(applicationOrigin(null, settings)).toBeUndefined();
    const other = configuration({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://zyxwvutsrqponmlkjihg.supabase.co" });
    expect(other.mode === "supabase" && other.cookie).not.toBe(settings.mode === "supabase" && settings.cookie);
  });
  it("menolak URL non-Cloud, HTTP publik, kredensial URL, path dan host yang menyerupai Supabase", () => {
    for (const url of [
      `http://${project}.supabase.co`, `https://${project}.supabase.co.evil.test`,
      `https://${project}.supabase.co:8443`, `https://${project}.supabase.co/path`,
      `https://name:password@${project}.supabase.co`, `https://${project}.supabase.co/?key=value`,
      `https://${project}.supabase.co/#ref`, "https://example.invalid", "http://localhost:5432",
    ]) expect(configuration({ ...env, NEXT_PUBLIC_SUPABASE_URL: url }).mode).toBe("invalid");
    for (const key of ["", "sb_secret_example", "eyJhbGciOiJIUzI1NiJ9.example.signature"]) {
      expect(configuration({ ...env, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }).mode).toBe("invalid");
    }
    expect(configuration({ ...env, FLOCKTOW_MODE: "demo" }).mode).toBe("invalid");
  });
  it("membatasi deployment ke origin HTTPS eksplisit, tanpa wildcard atau mode demo publik", () => {
    const settings = configuration({ ...env, FLOCKTOW_APP_URL: "https://flocktow.example/" });
    expect(settings).toMatchObject({ mode: "supabase", appOrigin: "https://flocktow.example" });
    expect(applicationOrigin("flocktow.example", settings)).toBe("https://flocktow.example");
    for (const host of ["other.example", "flocktow.example.evil.test", "127.0.0.1:3000", "flocktow.example:444"]) {
      expect(applicationOrigin(host, settings)).toBeUndefined();
    }
    for (const app of ["http://flocktow.example", "https://flocktow.example/path", "https://user:pass@flocktow.example", "https://flocktow.example?x=1", "https://*.vercel.app"]) {
      expect(configuration({ ...env, FLOCKTOW_APP_URL: app }).mode).toBe("invalid");
    }
    expect(configuration({ FLOCKTOW_MODE: "demo", FLOCKTOW_APP_URL: "https://flocktow.example" }).mode).toBe("invalid");
    expect(configuration({ ...env, NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321", FLOCKTOW_APP_URL: "https://flocktow.example" }).mode).toBe("invalid");
  });
  it("memeriksa origin impor/logout pada HTTP development dan HTTPS deployment", () => {
    const local = configuration(env);
    const remote = configuration({ ...env, FLOCKTOW_APP_URL: "https://flocktow.example" });
    expect(sameOrigin(new Headers({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" }), local)).toBe(true);
    expect(sameOrigin(new Headers({ host: "flocktow.example", origin: "https://flocktow.example" }), remote)).toBe(true);
    for (const origin of ["null", "http://flocktow.example", "https://other.example", "https://flocktow.example.evil.test"]) {
      expect(sameOrigin(new Headers({ host: "flocktow.example", origin }), remote)).toBe(false);
    }
    expect(sameOrigin(new Headers({ host: "flocktow.example" }), remote)).toBe(false);
    expect(sameOrigin(new Headers({ host: "other.example", origin: "https://flocktow.example", "x-forwarded-host": "flocktow.example" }), remote)).toBe(false);
  });
});
