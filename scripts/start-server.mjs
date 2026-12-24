#!/usr/bin/env node
/**
 * Production start for the Render web service.
 *
 * 1. Apply pending SQL migrations to DATABASE_URL.
 * 2. Run the compiled Nitro node server (`.output/server/index.mjs`).
 *
 * The process binds 0.0.0.0 and Render's PORT. It does not use `vite preview`.
 * A database that cannot be reached at boot exits non-zero so Render retries
 * instead of serving an unmigrated API. After boot, query failures stay inside
 * the request and return HTTP 503.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { hostedDatabaseUrl, isRenderWeb, shouldMigrate } from "./deploy-plan.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();
const entry = join(root, ".output", "server", "index.mjs");

function run(args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit", env });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

if (!shouldMigrate(process.env)) {
  console.error("[start] refusing to boot the API from a static frontend deploy");
  process.exit(1);
}
if (isRenderWeb(process.env) && !hostedDatabaseUrl(process.env)) {
  console.error(
    "[start] DATABASE_URL is not set on the Render web service. Refusing to start.",
  );
  console.error(
    "[start] The embedded database is not used on Render. Loading it uses about 475MB and the instance is killed at 512MB.",
  );
  console.error(
    "[start] Open the web service, not the static site. Environment → Add from database → your Render Postgres → Internal Database URL. Then redeploy.",
  );
  process.exit(1);
}
if (!existsSync(entry)) {
  console.error("[start] missing .output/server/index.mjs. Build with: npm run build:server");
  process.exit(1);
}

const migrated = await run(["scripts/migrate.mjs"], process.env);
if (migrated !== 0) process.exit(migrated);

const env = {
  ...process.env,
  HOST: "0.0.0.0",
  PORT: process.env.PORT || "3000",
  NODE_ENV: process.env.NODE_ENV || "production",
  // Set only for the running server. The build does not see this, so a
  // prerender during `vite build` cannot start a second discovery loop.
  SOLAI_MONITOR: "1",
};
const databaseUrl = hostedDatabaseUrl(process.env);
if (databaseUrl) env.DATABASE_URL = databaseUrl;
console.log(`[start] node .output/server/index.mjs on ${env.HOST}:${env.PORT}`);

const child = spawn(process.execPath, [entry], { cwd: root, stdio: "inherit", env });
let stopping = false;
function shutdown(signal) {
  if (stopping) {
    child.kill("SIGKILL");
    return;
  }
  stopping = true;
  child.kill(signal);
  const killer = setTimeout(() => child.kill("SIGKILL"), 12_000);
  killer.unref();
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => shutdown(signal));
}
child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 1);
});
