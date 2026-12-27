import { confirmImport } from "./actions";
import { ImportError } from "./error";
import type { Chunk } from "./schema";

export function splitRows<T extends Chunk["rows"][number]>(rows: T[]) {
  const parts: T[][] = [];
  const encoder = new TextEncoder();
  let size = 0;
  for (const row of rows) {
    const bytes = encoder.encode(JSON.stringify(row)).length + 1;
    if (bytes > 320 * 1024) throw new ImportError("Pesanan terlalu besar untuk dikirim.");
    if (!parts.length || parts.at(-1)!.length === 40 || size + bytes > 320 * 1024) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(row);
    size += bytes;
  }
  if (parts.length > 500) throw new ImportError("Laporan terlalu besar. Unduh laporan dengan periode yang lebih pendek.");
  return parts;
}

type Identity = Pick<Chunk, "business" | "session" | "revision">;
async function committed({ business, session, revision }: Identity) {
  const params = new URLSearchParams({ business, session, revision: String(revision) });
  try {
    const response = await fetch(`/api/import?${params}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
    return response.ok && (await response.json()).committed === true;
  } catch { return false; }
}

export async function upload(identity: Identity, files: string[], rows: Chunk["rows"], progress: (msg: string) => void) {
  const parts = splitRows(rows);
  for (const [i, batch] of parts.entries()) {
    progress(`Mengirim bagian ${i + 1} dari ${parts.length}…`);
    const body: Chunk = { ...identity, files, rows: batch, part: i + 1, parts: parts.length, count: rows.length };
    const response = await fetch("/api/import", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (!response?.ok) {
      if (response?.status === 403 || response?.status === 401) throw new ImportError("Akun berubah. Muat ulang Penjualan.");
      if (response?.status === 409) throw new ImportError("Impor tidak dapat dilanjutkan. Buka kembali formulir impor.");
      if (response?.status === 400) throw new ImportError("Periksa format dan ukuran file impor.");
      throw new ImportError("Pengiriman terputus. Klik Konfirmasi Impor lagi untuk melanjutkan.");
    }
    if ((await response.json()).committed) return { recovered: true };
  }
  progress("Menyimpan impor…");
  const result = await confirmImport({ ...identity, csv: rows[0]?.kind === "csv" }).catch(() => null);
  if (result?.error) throw new ImportError(result.error);
  if (result?.changes !== undefined) return { recovered: false };
  progress("Memeriksa status impor…");
  if (await committed(identity)) return { recovered: true };
  throw new ImportError("Status penyimpanan belum pasti. Klik Konfirmasi Impor lagi untuk memeriksa hasil impor ini.");
}
