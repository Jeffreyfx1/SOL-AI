#!/usr/bin/env node
/**
 * Render web-service start. Migrates, then serves the built app.
 *
 * Preview stays on 127.0.0.1:8081 unless this is Render, where the process
 * must listen on 0.0.0.0:$PORT. The static site does not use this script.
 */
import { spawn } from "node:child_process";
import { shouldMigrate } from "./deploy-plan.mjs";
import { projectRoot } from "./with-app-env.mjs";

const root = projectRoot();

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

const migrated = await run(["scripts/migrate.mjs"], process.env);
if (migrated !== 0) process.exit(migrated);

const onRender = process.env.RENDER === "true";
const host = onRender ? "0.0.0.0" : "127.0.0.1";
const port = process.env.PORT || "8081";
console.log(`[start] listening on ${host}:${port}`);

const child = spawn(
  process.execPath,
  ["scripts/with-app-env.mjs", "vite", "preview", "--host", host, "--port", port, "--strictPort"],
  { cwd: root, stdio: "inherit", env: process.env },
);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 1);
});
