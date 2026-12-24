#!/usr/bin/env node
/**
 * Static frontend. Writes `dist/` and never opens Postgres or reads API keys.
 *
 * Render static sites publish this directory. The browser still calls
 * `/_serverFn` and `/api` on the same origin; the static site rewrites those
 * paths to the web service.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { FRONTEND_PUBLISH_DIR, SECRET_ENV_KEYS } from "./deploy-plan.mjs";
import { renderWebManifest } from "./grok-pwa-shared.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();
const publishDir = join(root, FRONTEND_PUBLISH_DIR);

function childEnv() {
  const env = { ...process.env, SOLAI_FRONTEND: "1", NITRO_PRESET: "vercel" };
  const held = [];
  for (const key of SECRET_ENV_KEYS) {
    if (env[key]) held.push(env[key]);
    delete env[key];
  }
  return { env, held };
}

function runVite(env) {
  const result = spawnSync(process.execPath, ["scripts/with-app-env.mjs", "vite", "build"], {
    cwd: root,
    stdio: "inherit",
    env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function hasShell(dir) {
  return existsSync(join(dir, "_shell.html")) || existsSync(join(dir, "index.html"));
}

function findClientDir() {
  const candidates = [
    join(root, "dist", "client"),
    join(root, ".vercel", "output", "static"),
    join(root, ".output", "public"),
    join(root, "dist"),
  ];
  return candidates.find((dir) => existsSync(dir) && hasShell(dir)) ?? null;
}

function copyPublish(source) {
  const staging = join(root, ".frontend-publish");
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  cpSync(source, staging, { recursive: true });
  if (!existsSync(join(staging, "index.html"))) {
    const shell = join(staging, "_shell.html");
    if (!existsSync(shell)) {
      console.error("[frontend] build did not emit index.html or _shell.html");
      process.exit(1);
    }
    cpSync(shell, join(staging, "index.html"));
  }
  rmSync(publishDir, { recursive: true, force: true });
  mkdirSync(publishDir, { recursive: true });
  for (const name of readdirSync(staging)) {
    cpSync(join(staging, name), join(publishDir, name), { recursive: true });
  }
  rmSync(staging, { recursive: true, force: true });
}

function ensureManifest() {
  const file = join(publishDir, "__grok", "manifest.webmanifest");
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  // The web service renders this per host. The static file is the same
  // document with the default name, so the link in index.html resolves.
  writeFileSync(file, renderWebManifest(""));
}

function assertAssets() {
  const html = readFileSync(join(publishDir, "index.html"), "utf8");
  if (!html.includes("<script")) {
    console.error("[frontend] index.html has no script tag");
    process.exit(1);
  }
  const refs = [...html.matchAll(/\s(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1]);
  const missing = [];
  for (const ref of refs) {
    if (ref.startsWith("//")) continue;
    const path = ref.split(/[?#]/, 1)[0];
    if (path === "/" || path === "/index.html") continue;
    const file = join(publishDir, path);
    if (!existsSync(file)) missing.push(path);
  }
  if (missing.length) {
    console.error("[frontend] index.html references files that were not published:");
    for (const path of missing) console.error(`  ${path}`);
    process.exit(1);
  }
}

function assertNoSecrets(held) {
  const needles = held.filter((value) => value.length >= 12);
  if (!needles.length) return;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      const info = statSync(file);
      if (info.isDirectory()) walk(file);
      else if (/\.(html|js|css|json|svg|txt|webmanifest)$/.test(name)) files.push(file);
    }
  };
  walk(publishDir);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (needles.some((value) => text.includes(value))) {
      console.error(
        `[frontend] refusing to publish ${relative(root, file)} — a backend secret was inlined`,
      );
      process.exit(1);
    }
  }
}

const { env, held } = childEnv();
const dropped = SECRET_ENV_KEYS.filter((key) => process.env[key]);
console.log("[frontend] static build — migrations will not run");
if (dropped.length) {
  console.log(`[frontend] ignored server env for this build: ${dropped.join(", ")}`);
}
runVite(env);
const source = findClientDir();
if (!source) {
  console.error("[frontend] could not find the client shell (_shell.html or index.html)");
  process.exit(1);
}
console.log(`[frontend] client shell from ${relative(root, source) || "."}`);
copyPublish(source);
ensureManifest();
assertAssets();
assertNoSecrets(held);
console.log("[frontend] publish directory ready: dist");
