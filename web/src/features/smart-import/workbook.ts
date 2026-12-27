import { read, utils, type CellObject } from "xlsx";
import { clean, type Row, type Worksheet } from "./detect";
import { ImportError } from "./error";

const mb = 1024 * 1024;
export function validateFile(name: string, size: number) {
  if (size > 24 * mb) throw new ImportError("Batas 24 MB per file. Ekspor per minggu atau per bulan.");
  if (!/\.(csv|xlsx)$/i.test(name)) throw new ImportError("Pilih .xlsx atau .csv. Simpan ulang file .xls sebagai .xlsx.");
}

// SheetJS also accepts plain text as a workbook. Check the XLSX directory
// and declared expansion before asking the worker to decompress anything.
function checkZip(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const invalid = new ImportError("Excel rusak atau terkunci. Ekspor ulang sebagai XLSX tanpa sandi.");
  if (buffer.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) throw invalid;
  let pos = buffer.byteLength - 22;
  while (pos > 0 && buffer.byteLength - pos <= 65557 && view.getUint32(pos, true) !== 0x06054b50) pos--;
  if (view.getUint32(pos, true) !== 0x06054b50) throw invalid;
  let offset = view.getUint32(pos + 16, true), budget = 90 * mb;
  for (let n = view.getUint16(pos + 10, true); n > 0; n--) {
    if (offset + 46 > pos || view.getUint32(offset, true) !== 0x02014b50 || view.getUint16(offset + 8, true) & 1) throw invalid;
    budget -= view.getUint32(offset + 24, true);
    if (budget < 0) throw new ImportError("File Excel terlalu besar. Unduh laporan dengan periode yang lebih pendek.");
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
}

function cellValue(cell: CellObject) {
  if (cell.t === "n") {
    // Preserve zero-padded codes. Long numeric IDs already rounded by Excel
    // cannot be recovered; normalization rejects them instead of merging orders.
    if (cell.w && /^0\d+$/.test(cell.w)) return cell.w;
    return Number(cell.v);
  }
  return clean(cell.v);
}

export function workbook(file: string, bytes: ArrayBuffer): Worksheet[] {
  validateFile(file, bytes.byteLength);
  const csv = /\.csv$/i.test(file);
  if (!csv) checkZip(bytes);
  const input = csv ? new TextDecoder(new Uint8Array(bytes)[0] === 255 ? "utf-16le" : "utf-8", { fatal: true })
    .decode(bytes).replace(/^sep=.\r?\n/i, "") : bytes;
  if (typeof input === "string" && (input.includes("\0") || (input.match(/"/g)?.length ?? 0) % 2)) {
    throw new ImportError("Format CSV tidak valid. Periksa teks dan tanda petik.");
  }
  const book = read(input, { type: csv ? "string" : "array", raw: true, cellFormula: false, cellHTML: false });
  const sheets: Worksheet[] = [];
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name];
    const byRow = new Map<number, Row>();
    for (const key of Object.keys(sheet)) {
      if (key.startsWith("!")) continue;
      const cell = sheet[key] as CellObject;
      if (!clean(cell.v)) continue;
      const { r, c } = utils.decode_cell(key);
      if (c > 600 || r > 100000) throw new ImportError("Terlalu banyak baris atau kolom. Perkecil periode ekspor.");
      const row = byRow.get(r) ?? [];
      row[c] = cellValue(cell);
      byRow.set(r, row);
    }
    const lines = [...byRow.keys()].sort((a, b) => a - b);
    if (lines.length) sheets.push({ file, name: csv ? "CSV" : name, rows: lines.map(i => byRow.get(i)!),
      lines: lines.map(i => i + 1), epoch: !!book.Workbook?.WBProps?.date1904 });
  }
  if (!sheets.length) throw new ImportError("File tidak berisi data. Pilih laporan yang berisi transaksi.");
  return sheets;
}
