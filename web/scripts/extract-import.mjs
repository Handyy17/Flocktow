// Copy only static labels and the scoped stylesheet from the audited local HTML.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const source = readFileSync(new URL("../../references/index.smart-import.html", import.meta.url), "utf8").replaceAll("\r\n", "\n");
if (createHash("sha256").update(source).digest("hex") !== "4fe2b697685e30502edfa865f980f882346a0a02e8ecdeed82d947c8fddabc8a") {
  throw Error("Periksa kembali HTML Smart Import.");
}
const folder = new URL("../src/features/smart-import/", import.meta.url);
mkdirSync(folder, { recursive: true });
const css = source.split("<style>")[2].split("</style>")[0].trim();
const fields = source.slice(source.indexOf("const fields={"), source.indexOf("const aliases="));
const entries = key => Object.fromEntries([...fields.split(`const ${key}={`)[1].split("};")[0]
  .matchAll(/(\w+):'([^']+)'/g)].map(([, name, value]) => [name, value]));
const titles = entries("titles");
const labels = entries("fields");
if (Object.keys(titles).length !== 42 || !Object.keys(titles).every(key => labels[key])) throw Error("Kolom tidak lengkap.");
writeFileSync(new URL("labels.json", folder), JSON.stringify({ labels, titles }, null, 2) + "\n", { flag: "wx" });
writeFileSync(new URL("../../styles/smart-import.css", folder), css + "\n", { flag: "wx" });
