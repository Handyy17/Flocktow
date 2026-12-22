import { validateFile, workbook } from "../features/smart-import/workbook";

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    validateFile(file.name, file.size);
    self.postMessage({ sheets: workbook(file.name, await file.arrayBuffer()) });
  } catch (err) {
    const message = err instanceof Error && /^(Batas|Pilih|Excel|Workbook|File|Terlalu|Format CSV)/.test(err.message)
      ? err.message : "Struktur file tidak valid. Periksa format atau ekspor ulang.";
    self.postMessage({ error: message });
  }
};
