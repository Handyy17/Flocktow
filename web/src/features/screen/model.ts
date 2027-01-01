import { z } from "zod";

export const screenView = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("code"), screen: z.string(), business: z.string(), size: z.int().min(21).max(177), path: z.string(), serverTime: z.number() }),
  z.object({ kind: z.enum(["closed", "failed"]), message: z.string() }),
]);
export type ScreenView = z.infer<typeof screenView>;
export const screenClosed: ScreenView = { kind: "closed", message: "Layar ini sudah tidak aktif. Hubungi Owner bisnis Anda, atau masuk dengan akun layar yang baru." };

const step = 30_000;
// A code belongs to one half minute of server time. The database accepts it for
// two more, so it is hidden while a scan still has 30 seconds left.
export function codeTiming(serverTime: number) {
  const start = Math.floor(serverTime / step) * step;
  return { next: start + step + 500 - serverTime, stale: start + 2 * step - serverTime };
}

// Dark modules as one SVG path, one rectangle per horizontal run.
export function qrPath(rows: boolean[][]) {
  return rows.map((row, y) => row.reduce((path, dark, x) => {
    if (!dark || row[x - 1]) return path;
    let end = x + 1;
    while (row[end]) end++;
    return `${path}M${x} ${y}h${end - x}v1h-${end - x}z`;
  }, "")).join("");
}
