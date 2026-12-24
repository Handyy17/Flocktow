// One-way import. Never overwrite edited styles or include external scripts.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const input = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const digest = createHash("sha256").update(input.replace(/\r?\n/g, "\r\n")).digest("hex");
if (digest !== "ecdcc573e02d37cd2d8f7919c8f886dc246150bd071f1baadffa286e80204891") {
  throw Error("Versi HTML inventaris berbeda dari acuan Tahap 0.");
}
const css = input.split("<style>")[1].split("</style>")[0].trim();
const output = new URL("../src/styles/", import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL("flocktow.css", output), css.replace(/}\s*/g, "}\n"), { flag: "wx" });
