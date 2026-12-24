import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(
  root,
  ".vercel/output/functions/__server.func/_libs/electric-sql__pglite.mjs",
);
if (!existsSync(bundle)) {
  console.log("[pglite] bundle not present, skip asset copy");
  process.exit(0);
}
const destDir = dirname(bundle);
for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
  copyFileSync(join(root, "node_modules/@electric-sql/pglite/dist", name), join(destDir, name));
}
console.log("[pglite] copied data and wasm next to the server bundle");
