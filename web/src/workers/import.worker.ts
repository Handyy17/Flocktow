import { ImportError } from "../features/smart-import/error";
import { validateFile, workbook } from "../features/smart-import/workbook";

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    validateFile(file.name, file.size);
    self.postMessage({ sheets: workbook(file.name, await file.arrayBuffer()) });
  } catch (err) {
    const message = err instanceof ImportError ? err.message : "File tidak dapat dibaca. Periksa format atau ekspor ulang.";
    self.postMessage({ error: message });
  }
};
