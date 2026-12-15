import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../lib/runtime/", import.meta.url);
const files = {};
for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts")).sort()) {
  files[name] = readFileSync(new URL(name, dir), "utf8");
}
const hash = createHash("sha256");
for (const [k, v] of Object.entries(files)) hash.update(`${k}\n${v}\n`);
const out = `export const RUNTIME_FILES: Record<string, string> = ${JSON.stringify(files, null, 2)};\n\nexport const RUNTIME_HASH = ${JSON.stringify(hash.digest("hex"))};\n`;
writeFileSync(new URL("../lib/codegen/runtime-source.generated.ts", import.meta.url), out);
console.log(`embedded ${Object.keys(files).length} runtime files`);
