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
import { pathToFileURL } from "node:url";
import { FRONTEND_PUBLISH_DIR, SECRET_ENV_KEYS } from "./deploy-plan.mjs";
import { renderWebManifest } from "./grok-pwa-shared.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();
const publishDir = join(root, FRONTEND_PUBLISH_DIR);

function childEnv() {
  const env = { ...process.env, SOLAI_FRONTEND: "1" };
  // The static site is a client bundle. A Vercel or Node Nitro preset would
  // emit a server (and open PGLite while prerendering it).
  delete env.NITRO_PRESET;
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
  // Client shell only. Never `.vercel/output` or `.output` — those are server builds.
  const client = join(root, "dist", "client");
  if (existsSync(client) && hasShell(client)) return client;
  if (hasShell(publishDir)) return publishDir;
  return null;
}

/**
 * The prerender shell can name a stylesheet from a previous hash while Vite
 * wrote a new `styles-*.css`. Point the HTML at the file that exists.
 * A reference that still has no file is left alone so the publish check fails.
 */
export function alignAssetRefs(html, assetNames) {
  const names = new Set(assetNames);
  return html.replace(/\s(?:src|href)="(\/assets\/[^"]+)"/g, (full, ref) => {
    const path = ref.split(/[?#]/, 1)[0];
    const file = path.slice("/assets/".length);
    if (!file || names.has(file)) return full;
    const hashed = file.match(/^(.*?-)[A-Za-z0-9_-]{6,}\.(css|js)$/);
    if (!hashed) return full;
    const candidates = [...names].filter(
      (name) => name.startsWith(hashed[1]) && name.endsWith(`.${hashed[2]}`),
    );
    if (candidates.length !== 1) return full;
    const suffix = ref.slice(path.length);
    return full.replace(ref, `/assets/${candidates[0]}${suffix}`);
  });
}

function usePrerenderShell(dir) {
  const shell = join(dir, "_shell.html");
  if (!existsSync(shell)) return;
  cpSync(shell, join(dir, "index.html"));
}

function alignPublishedHtml(dir) {
  const index = join(dir, "index.html");
  const assetDir = join(dir, "assets");
  if (!existsSync(index) || !existsSync(assetDir)) return;
  const names = readdirSync(assetDir);
  const html = readFileSync(index, "utf8");
  const next = alignAssetRefs(html, names);
  if (next !== html) writeFileSync(index, next);
}
function copyPublish(source) {
  const staging = join(root, ".frontend-publish");
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  cpSync(source, staging, { recursive: true });
  // The prerender writes `_shell.html`. A cached `index.html` can still name
  // the previous stylesheet after Vite has replaced the file.
  usePrerenderShell(staging);
  if (!existsSync(join(staging, "index.html"))) {
    console.error("[frontend] build did not emit index.html or _shell.html");
    process.exit(1);
  }
  alignPublishedHtml(staging);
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
    const assets = join(publishDir, "assets");
    if (existsSync(assets)) {
      console.error("[frontend] files that were published in assets:");
      for (const name of readdirSync(assets)) {
        if (name.endsWith(".css") || name.startsWith("index-") || name.startsWith("styles-")) {
          console.error(`  ${name}`);
        }
      }
    }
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

function main() {
  rmSync(publishDir, { recursive: true, force: true });
  const { env, held } = childEnv();
  const dropped = SECRET_ENV_KEYS.filter((key) => process.env[key]);
  const vercelMarker = join(root, ".vercel", "output", "nitro.json");
  const vercelBefore = existsSync(vercelMarker) ? statSync(vercelMarker).mtimeMs : 0;
  console.log("[frontend] static build — migrations will not run");
  if (dropped.length) {
    console.log(`[frontend] ignored server env for this build: ${dropped.join(", ")}`);
  }
  runVite(env);
  const source = findClientDir();
  if (!source) {
    console.error("[frontend] could not find the client shell (_shell.html or index.html) under dist/client");
    process.exit(1);
  }
  if (source.includes(`${join(root, ".vercel")}`) || source.includes(`${join(root, ".output")}`)) {
    console.error("[frontend] refusing to publish a Nitro server directory");
    process.exit(1);
  }
  console.log(`[frontend] client shell from ${relative(root, source) || "."}`);
  copyPublish(source);
  ensureManifest();
  assertAssets();
  assertNoSecrets(held);
  const vercelAfter = existsSync(vercelMarker) ? statSync(vercelMarker).mtimeMs : 0;
  if (vercelAfter > vercelBefore) {
    console.error("[frontend] this static build created a Vercel server. It must publish dist only.");
    process.exit(1);
  }
  console.log("[frontend] publish directory ready: dist");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
