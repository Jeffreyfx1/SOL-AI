import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function findBundles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const file = join(dir, name);
    let info;
    try {
      info = statSync(file);
    } catch {
      continue;
    }
    if (info.isDirectory()) findBundles(file, acc);
    else if (name.includes("electric-sql__pglite") && /\.m?js$/.test(name)) acc.push(file);
  }
  return acc;
}

const bundles = [
  ...findBundles(join(root, ".vercel", "output", "functions")),
  ...findBundles(join(root, ".output")),
];
if (bundles.length === 0) {
  console.log("[pglite] bundle not present, skip asset copy");
  process.exit(0);
}
for (const bundle of bundles) {
  const destDir = dirname(bundle);
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    copyFileSync(join(root, "node_modules/@electric-sql/pglite/dist", name), join(destDir, name));
  }
}
console.log(`[pglite] copied data and wasm next to ${bundles.length} server bundle(s)`);
