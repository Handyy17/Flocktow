import { encode } from "uqr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { codeTiming, qrPath, screenClosed, screenView, secondsLeft } from "@/features/screen/model";
import { screenCode } from "@/features/screen/queries";

const host = vi.hoisted(() => ({ value: "flocktow.example" as string | null }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(host.value ? { host: host.value } : {}) }));
vi.mock("@/lib/supabase/config", async original => ({
  ...await original<typeof import("@/lib/supabase/config")>(),
  applicationOrigin: (value: string | null) => value === "flocktow.example" ? `https://${value}` : undefined,
}));

const code = "Ab1_-".repeat(9) + "xyz";
const row = { screen_name: "Lantai 1", business_name: "Studio", code, server_time: "2026-12-19T05:00:12.345678+00:00" };
const client = (data: unknown, error: { code: string } | null = null) =>
  ({ rpc: vi.fn().mockResolvedValue({ data, error }) }) as unknown as Parameters<typeof screenCode>[0];
// Rebuild the module matrix from the drawn path.
function modules(path: string, size: number) {
  const rows = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const [, x, y, length] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    rows[Number(y)].fill(true, Number(x), Number(x) + Number(length));
  }
  return rows;
}

beforeEach(() => { host.value = "flocktow.example"; });

describe("Layar QR studio", () => {
  it("menggambar setiap modul gelap tepat satu kali", () => {
    expect(qrPath([[true, true, false, true], [false, false, false, false]])).toBe("M0 0h2v1h-2zM3 0h1v1h-1z");
    const matrix = encode(`https://flocktow.example/host?k=${code}`, { ecc: "M", border: 0 });
    expect(modules(qrPath(matrix.data), matrix.size)).toEqual(matrix.data);
  });
  it("mengganti kode setelah batas 30 detik dan menyembunyikannya sebelum kedaluwarsa", () => {
    const start = Date.parse("2026-12-19T05:00:00Z");
    expect(codeTiming(start)).toEqual({ next: 30_500, stale: 60_000 });
    expect(codeTiming(start + 29_999)).toEqual({ next: 501, stale: 30_001 });
    expect(codeTiming(start + 30_000)).toEqual({ next: 30_500, stale: 60_000 });
  });
  it("menghitung mundur sampai kode berikutnya menurut waktu server", () => {
    const start = Date.parse("2026-12-19T05:00:00Z");
    expect(secondsLeft(start, 0)).toBe(30);
    expect(secondsLeft(start, 4_001)).toBe(26);
    expect(secondsLeft(start + 29_200, 0)).toBe(1);
    expect(secondsLeft(start + 29_200, 5_000)).toBe(0);
  });
  it("membuat QR berisi alamat aplikasi dan kode dari database", async () => {
    const view = await screenCode(client([row]));
    expect(view).toMatchObject({ kind: "code", screen: "Lantai 1", business: "Studio", serverTime: Date.parse(row.server_time) });
    if (view.kind !== "code") return;
    const expected = encode(`https://flocktow.example/host?k=${code}`, { ecc: "M", border: 0 });
    expect(modules(view.path, view.size)).toEqual(expected.data);
    expect(screenView.parse(JSON.parse(JSON.stringify(view)))).toEqual(view);
  });
  it("tidak menampilkan kode bila layar dicabut, data rusak atau alamat tidak dikenal", async () => {
    await expect(screenCode(client(null, { code: "42501" }))).resolves.toEqual(screenClosed);
    for (const broken of [client(null, { code: "PGRST000" }), client([]), client([row, row]), client([{ ...row, code: "pendek" }])]) {
      await expect(screenCode(broken)).resolves.toMatchObject({ kind: "failed" });
    }
    host.value = "lain.example";
    await expect(screenCode(client([row]))).resolves.toMatchObject({ kind: "failed" });
  });
});
