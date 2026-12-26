import { readdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

export const defaultLogo = "IMG_1067.PNG";

// Check the actual directory entries, including case, on Windows and Linux.
// Never resolve a user-supplied path or follow a symlink out of logo/.
export async function logoBackground(requested: string | undefined) {
  const directory = join(process.cwd(), "logo");
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const file = requested?.trim();
  for (const name of new Set([file, defaultLogo])) {
    if (!name || !/^[\w-][\w. -]*\.(?:png|jpe?g|webp)$/i.test(name) ||
      !entries.some(entry => entry.isFile() && entry.name === name)) continue;
    try {
      // The original .PNG files contain JPEG data. Decode by signature and
      // remove the outer margin without altering the lettering or highlights.
      const image = sharp(join(directory, name), { limitInputPixels: 25_000_000 });
      const { format } = await image.metadata();
      if (format !== "jpeg" && format !== "png" && format !== "webp") continue;
      const webp = await image.autoOrient().trim({ threshold: 40 })
        .resize(144, 144, { fit: "contain", background: "transparent" })
        .webp({ quality: 92 }).toBuffer();
      return `white url(data:image/webp;base64,${webp.toString("base64")}) center / 94% no-repeat`;
    } catch {
      // An unreadable custom logo must not prevent sign-in.
    }
  }
  return "var(--accent)";
}

// One small, public image per server process. No account data or network
// requests; the isolated HTML preview already permits data: images.
let background: Promise<string> | undefined;
export function configuredLogo() {
  return background ??= logoBackground(process.env.FLOCKTOW_LOGO_FILE);
}
